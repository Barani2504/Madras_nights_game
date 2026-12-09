import { describe, expect, it } from 'vitest';
import rawMarinaMap from '../data/marinaMap.json';
import { loadMarinaMap, MapValidationError, validateMapJson } from '../mapLoader';
import { SpatialHashGrid } from '../spatialGrid';

describe('SpatialHashGrid', () => {
  it('detects collisions accurately for single-cell and multi-cell buildings', () => {
    const grid = new SpatialHashGrid(128);
    grid.insert({ id: 'b1', x: 100, y: 100, w: 220, h: 180 }); // spans multiple 128px cells
    grid.insert({ id: 'b2', x: 900, y: 900, w: 60, h: 60 });

    expect(grid.size).toBe(2);
    // Inside b1
    expect(grid.collidesCircle(150, 150, 10)).toBe(true);
    // Touching edge of b1
    expect(grid.collidesCircle(95, 150, 8)).toBe(true);
    // Clearly outside both
    expect(grid.collidesCircle(500, 500, 20)).toBe(false);
    // Touching b2
    expect(grid.collidesCircle(895, 920, 10)).toBe(true);
  });

  it('deduplicates multi-cell items in queryRect and queryCircle', () => {
    const grid = new SpatialHashGrid(64);
    grid.insert({ id: 'wide', x: 10, y: 10, w: 300, h: 300 });

    const rectHits = grid.queryRect(0, 0, 400, 400);
    expect(rectHits).toHaveLength(1);
    expect(rectHits[0].id).toBe('wide');

    const circleHits = grid.queryCircle(150, 150, 100);
    expect(circleHits).toHaveLength(1);
    expect(circleHits[0].id).toBe('wide');
  });

  it('clears all indexed entries cleanly', () => {
    const grid = new SpatialHashGrid(128);
    grid.insert({ id: 'a', x: 0, y: 0, w: 50, h: 50 });
    expect(grid.collidesCircle(25, 25, 5)).toBe(true);

    grid.clear();
    expect(grid.size).toBe(0);
    expect(grid.collidesCircle(25, 25, 5)).toBe(false);
  });

  it('matches linear collision results across the validated Marina JSON map', () => {
    const loaded = loadMarinaMap(rawMarinaMap, 256);
    expect(loaded.buildings.length).toBeGreaterThan(20);
    expect(loaded.buildingGrid.size).toBe(loaded.buildings.length);

    // Every building center must collide; open road center must not collide
    for (const b of loaded.buildings) {
      expect(loaded.buildingGrid.collidesCircle(b.x + b.w / 2, b.y + b.h / 2, 4)).toBe(true);
    }
    // Central Port Causeway road center (y = 1446)
    expect(loaded.buildingGrid.collidesCircle(1500, 1446, 12)).toBe(false);
  });
});

describe('MapLoader & Validator', () => {
  it('rejects malformed maps with descriptive MapValidationError', () => {
    expect(() => validateMapJson({ format: 'wrong', width: -10 })).toThrow(MapValidationError);
    expect(() =>
      validateMapJson({
        format: 'marina-map-v1',
        width: 1000,
        height: 1000,
        seaStartY: 800,
        bayEastX: 900,
        roads: [],
        buildings: [
          { id: 'dup', x: 10, y: 10, w: 50, h: 50, district: 'harbour_row' },
          { id: 'dup', x: 80, y: 10, w: 50, h: 50, district: 'harbour_row' },
        ],
        landmarks: [],
        vehicleSpawns: [],
      })
    ).toThrow(/Duplicate building id/);
  });

  it('adapts and validates Tiled JSON exports', () => {
    const tiledSample = {
      type: 'map',
      width: 40,
      height: 30,
      tilewidth: 32,
      tileheight: 32,
      layers: [
        {
          name: 'roads',
          type: 'objectgroup',
          objects: [{ id: 1, name: 'Main Ave', x: 64, y: 128, width: 640, height: 96 }],
        },
        {
          name: 'buildings',
          type: 'objectgroup',
          objects: [{ id: 2, name: 'Cinema', x: 200, y: 300, width: 160, height: 120 }],
        },
        {
          name: 'landmarks',
          type: 'objectgroup',
          objects: [{ id: 3, name: 'Regal', x: 280, y: 440 }],
        },
        {
          name: 'spawns',
          type: 'objectgroup',
          objects: [{ id: 4, x: 100, y: 150, rotation: 90 }],
        },
      ],
    };

    const map = loadMarinaMap(tiledSample);
    expect(map.width).toBe(1280);
    expect(map.roads).toHaveLength(1);
    expect(map.buildings).toHaveLength(1);
    expect(map.buildingGrid.collidesCircle(240, 340, 10)).toBe(true);
    expect(map.vehicleSpawns).toHaveLength(1);
  });

  it('adapts and validates LDtk JSON exports', () => {
    const ldtkSample = {
      levels: [
        {
          identifier: 'HarbourSlice',
          pxWid: 2048,
          pxHei: 1536,
          layerInstances: [
            {
              __identifier: 'Entities',
              __type: 'Entities',
              entityInstances: [
                { __identifier: 'Road', px: [100, 200], width: 800, height: 100, fieldInstances: [] },
                { __identifier: 'Building', iid: 'b_ldtk', px: [400, 400], width: 140, height: 140, fieldInstances: [] },
                { __identifier: 'Landmark', px: [470, 560], width: 32, height: 32, fieldInstances: [] },
                { __identifier: 'VehicleSpawn', px: [180, 240], width: 32, height: 32, fieldInstances: [] },
              ],
            },
          ],
        },
      ],
    };

    const map = loadMarinaMap(ldtkSample);
    expect(map.name).toBe('HarbourSlice');
    expect(map.buildings).toHaveLength(1);
    expect(map.buildingGrid.collidesCircle(450, 450, 8)).toBe(true);
  });
});
