import { describe, expect, it } from 'vitest';
import { SpatialHashGrid } from '../spatialGrid';
import { NavGrid } from '../systems/navGrid';
import type { BuildingRect } from '../types';
import { generateExpandedMadrasCity } from '../world/cityGenerator';
import { generateChunkModularBuildings } from '../world/modularBuildings';
import {
  COOUM_CANAL,
  ELEVATED_DECKS,
  getBaseTerrainHeight,
  getCooumCenterY,
  getCooumHalfWidth,
  getElevatedDeckHeight,
  getGroundHeight,
  getTerrainSurfaceKind,
  isInCooumRiverWater,
  isNavigableRiverWater,
  isOnBridgeOrFlyover,
  isWaterBlockedForLand,
} from '../world/terrainHeight';
import {
  CORE_CITY_BOUNDS,
  EXPANDED_BAY_EAST_X,
  EXPANDED_SEA_START_Y,
  EXPANDED_WORLD_HEIGHT,
  EXPANDED_WORLD_WIDTH,
} from '../world/worldCoords';
import { BUILDINGS, PROCEDURAL_ROADS, ROADS } from '../worldData';

describe('Real-World 1987 Chennai (Madras) Map Geography, Waterways & Bridges', () => {
  it('routes the Cooum River continuously west-to-east all the way into the Bay of Bengal estuary', () => {
    expect(COOUM_CANAL.maxX).toBeGreaterThan(EXPANDED_BAY_EAST_X);

    // Check west, mid-city, east, and estuary mouth along the river centerline
    for (const x of [900, 4800, 9600, 14200, 16800, EXPANDED_BAY_EAST_X - 80]) {
      const cy = getCooumCenterY(x);
      expect(getBaseTerrainHeight(x, cy)).toBeLessThan(-4);
      expect(getTerrainSurfaceKind(x, cy)).toBe('canal');
      expect(isInCooumRiverWater(x, cy)).toBe(true);
    }

    // Estuary mouth widens naturally near the Bay of Bengal compared to inland
    expect(getCooumHalfWidth(EXPANDED_BAY_EAST_X - 60)).toBeGreaterThan(getCooumHalfWidth(4000));
  });

  it('blocks land traffic/pedestrians in Cooum River water everywhere except on bridges, while allowing boats into the estuary', () => {
    // Open river water between Harris Bridge (x=8214) and Triplicane Bridge (x=10940)
    const openRiverX = 9500;
    const openRiverY = getCooumCenterY(openRiverX);
    expect(isOnBridgeOrFlyover(openRiverX, openRiverY)).toBe(false);
    expect(isWaterBlockedForLand(openRiverX, openRiverY, 10)).toBe(true);
    expect(isNavigableRiverWater(openRiverX, openRiverY, 14)).toBe(true);

    // On Napier Bridge over the Cooum estuary: land travel is open and elevated above water
    const napier = ELEVATED_DECKS.find((d) => d.id === 'napier_bridge');
    expect(napier).toBeDefined();
    if (napier) {
      const bx = napier.x + napier.w * 0.5;
      const by = getCooumCenterY(bx);
      expect(isOnBridgeOrFlyover(bx, by)).toBe(true);
      expect(isWaterBlockedForLand(bx, by, 10)).toBe(false);
      expect(getGroundHeight(bx, by)).toBeGreaterThan(napier.deckHeight - 5);
    }

    // Bay of Bengal east of shoreline is deep ocean water
    expect(getTerrainSurfaceKind(EXPANDED_BAY_EAST_X + 200, 10000)).toBe('water');
    expect(getBaseTerrainHeight(EXPANDED_BAY_EAST_X + 200, 10000)).toBeLessThan(-4);
  });

  it('provides engineered Chennai bridges for all 8 N-S river crossings plus flyovers with smooth ramp transitions', () => {
    const riverBridges = ELEVATED_DECKS.filter((d) => d.orientation === 'v');
    const flyovers = ELEVATED_DECKS.filter((d) => d.orientation === 'h');
    expect(riverBridges.length).toBeGreaterThanOrEqual(8);
    expect(flyovers.length).toBeGreaterThanOrEqual(2);

    const napier = ELEVATED_DECKS.find((d) => d.id === 'napier_bridge');
    expect(napier?.bridgeStyle).toBe('bowstring_arch');

    for (const deck of ELEVATED_DECKS) {
      const cx = deck.x + deck.w * 0.5;
      const cz = deck.y + deck.h * 0.5;
      const midH = getElevatedDeckHeight(cx, cz);
      expect(midH).not.toBeNull();
      expect(midH!).toBeGreaterThan(22);

      // Start & end ramp edges meet terrain cleanly without a sudden cliff
      const startX = deck.orientation === 'h' ? deck.x + 1 : cx;
      const startZ = deck.orientation === 'h' ? cz : deck.y + 1;
      const startDeckH = getElevatedDeckHeight(startX, startZ)!;
      const startBaseH = getBaseTerrainHeight(startX, startZ);
      expect(Math.abs(startDeckH - startBaseH)).toBeLessThan(2.5);
    }
  });

  it('never runs flat non-bridge procedural roads underwater through the Cooum River channel', () => {
    const flatRoads = PROCEDURAL_ROADS.filter(
      (r) => r.roadClass !== 'bridge' && r.roadClass !== 'flyover'
    );
    for (const r of flatRoads) {
      const steps = 12;
      for (let i = 1; i < steps; i++) {
        const t = i / steps;
        const sx = r.orientation === 'h' ? r.x + r.w * t : r.x + r.w * 0.5;
        const sz = r.orientation === 'v' ? r.y + r.h * t : r.y + r.h * 0.5;
        const inWater = isInCooumRiverWater(sx, sz, -8);
        const onBridge = isOnBridgeOrFlyover(sx, sz, 24);
        expect(inWater && !onBridge).toBe(false);
      }
    }
  });

  it('connects expanded arterials seamlessly into Core City boundary roads and keeps all buildings dry', () => {
    const connectsWestCore = PROCEDURAL_ROADS.some(
      (r) =>
        r.orientation === 'h' &&
        r.x + r.w >= CORE_CITY_BOUNDS.minX + 100 &&
        r.y >= CORE_CITY_BOUNDS.minY &&
        r.y <= CORE_CITY_BOUNDS.maxY
    );
    const connectsNorthCore = PROCEDURAL_ROADS.some(
      (r) =>
        r.orientation === 'v' &&
        r.y + r.h >= CORE_CITY_BOUNDS.minY + 100 &&
        r.x >= CORE_CITY_BOUNDS.minX &&
        r.x <= CORE_CITY_BOUNDS.maxX
    );
    expect(connectsWestCore).toBe(true);
    expect(connectsNorthCore).toBe(true);

    // Every procedural building stays clear of Cooum River water & Bay of Bengal
    const city = generateExpandedMadrasCity([], []);
    for (const b of city.buildings) {
      const bx = b.x + b.w * 0.5;
      const bz = b.y + b.h * 0.5;
      expect(isInCooumRiverWater(bx, bz, 10)).toBe(false);
      expect(getTerrainSurfaceKind(bx, bz)).not.toBe('water');
      expect(getTerrainSurfaceKind(bx, bz)).not.toBe('canal');
    }
  });

  it('produces 4-sided windowed modular buildings with architectural plinths and stepped gopurams', () => {
    const city = generateExpandedMadrasCity([], []);
    const temple = city.buildings.find((b) => b.typology === 'temple_gopuram');
    const civic = city.buildings.find((b) => b.typology === 'indo_saracenic');
    const apt = city.buildings.find((b) => b.typology === 'apartment' && b.h >= 70);
    expect(temple).toBeDefined();
    expect(civic).toBeDefined();
    expect(apt).toBeDefined();

    const layout = generateChunkModularBuildings('2,2', [temple!, civic!, apt!], 1.0);
    // East/West side windows exist (depth sx <= 2.0, span sz >= 10) in addition to North/South windows
    const allWins = [...layout.windowDarkBoxes, ...layout.windowLitBoxes];
    const hasSideWindows = allWins.some((w) => w.sx <= 2.0 && w.sz >= 10);
    const hasFrontBackWindows = allWins.some((w) => w.sz <= 2.0 && w.sx >= 10);
    expect(hasSideWindows).toBe(true);
    expect(hasFrontBackWindows).toBe(true);
    expect(layout.trimBoxes.length).toBeGreaterThanOrEqual(6);
  });

  it('bakes NavGrid so open Cooum River water is unwalkable while bridge decks remain walkable', () => {
    const buildingGrid = new SpatialHashGrid<BuildingRect>(256);
    for (const b of BUILDINGS) {
      buildingGrid.insert(b);
    }
    const nav = new NavGrid({
      worldWidth: EXPANDED_WORLD_WIDTH,
      worldHeight: EXPANDED_WORLD_HEIGHT,
      seaStartY: EXPANDED_SEA_START_Y,
      bayEastX: EXPANDED_BAY_EAST_X,
      cellSize: 64,
      roads: ROADS,
      buildingGrid,
    });

    const openX = 9500;
    const openY = getCooumCenterY(openX);
    expect(nav.isWalkableWorld(openX, openY)).toBe(false);

    const napier = ELEVATED_DECKS.find((d) => d.id === 'napier_bridge')!;
    const bridgeX = napier.x + napier.w * 0.5;
    const bridgeY = getCooumCenterY(bridgeX);
    expect(nav.isWalkableWorld(bridgeX, bridgeY)).toBe(true);
  });
});
