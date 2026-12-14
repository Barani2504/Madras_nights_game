import { describe, expect, it, vi } from 'vitest';
import { EntityPool } from '../pool';
import { SeededRng } from '../rng';
import { NpcEntity, PlayerState, SpikeStripEntity, VehicleEntity, WorldCollision } from '../simTypes';
import { AiSystem } from '../systems/ai';
import { NAV_BLOCKED, NAV_ROAD, NAV_SIDEWALK, NavGrid } from '../systems/navGrid';
import { MAX_AMBIENT_PEDESTRIANS, MAX_AMBIENT_TRAFFIC, SpawnerSystem } from '../systems/spawner';
import { TrafficGraph } from '../systems/trafficGraph';
import { VehiclePhysicsSystem } from '../systems/vehiclePhysics';
import { WantedSystem } from '../systems/wantedSystem';
import {
  BAY_EAST_X,
  BUILDING_GRID,
  BUILDINGS,
  LANDMARKS,
  LIGHTHOUSE_PIER,
  ROADS,
  SEA_START_Y,
  SHOPS,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from '../worldData';

function makeTestCollision(): WorldCollision {
  const collidesBuilding = (x: number, y: number, r: number) => BUILDING_GRID.collidesCircle(x, y, r);
  return {
    buildingGrid: BUILDING_GRID,
    collidesBuilding,
    isBlockedForFoot: (x, y, r) =>
      x < 120 || x > BAY_EAST_X - 18 || y < 140 || y > SEA_START_Y - 12 || collidesBuilding(x, y, r),
    isBlockedForVehicle: (x, y, r) =>
      x < 130 || x > BAY_EAST_X - 24 || y < 150 || y > SEA_START_Y - 14 || collidesBuilding(x, y, r),
    findSafeSpotNear: (x, y) => ({ x, y }),
  };
}

function makePlayer(x = 1200, y = 2480): PlayerState {
  return {
    x,
    y,
    prevX: x,
    prevY: y,
    vx: 160,
    vy: 0,
    angle: 0,
    prevAngle: 0,
    hp: 100,
    maxHp: 100,
    armour: 50,
    maxArmour: 100,
    weapon: 'pistol',
    attackCooldown: 0,
    meleeSwingTimer: 0,
    hitFlash: 0,
    vehicleId: null,
    walkCycle: 0,
  };
}

describe('Phase 3 Living World Systems', () => {
  it('expands Marina map to ~2x original area with zero building overlaps and all shops & respawn landmarks', () => {
    const originalArea = 3840 * 2880;
    const newArea = WORLD_WIDTH * WORLD_HEIGHT;
    expect(newArea / originalArea).toBeGreaterThanOrEqual(2.0);
    expect(BUILDINGS.length).toBeGreaterThanOrEqual(60);
    expect(SHOPS.map((s) => s.kind).sort()).toEqual(['clothing', 'garage', 'safehouse', 'weapon']);
    expect(LANDMARKS.marina_hospital).toBeDefined();
    expect(LANDMARKS.police_depot).toBeDefined();
    expect(LANDMARKS.gears_garage).toBeDefined();
    expect(LANDMARKS.lighthouse).toBeDefined();

    // Verify no building overlaps a road
    for (const b of BUILDINGS) {
      for (const r of ROADS) {
        const overlaps =
          b.x < r.x + r.w && b.x + b.w > r.x && b.y < r.y + r.h && b.y + b.h > r.y;
        expect(overlaps).toBe(false);
      }
    }
  });

  it('builds a sidewalk-preferring NavGrid and routes A* around buildings', () => {
    const grid = new NavGrid({
      worldWidth: WORLD_WIDTH,
      worldHeight: WORLD_HEIGHT,
      seaStartY: SEA_START_Y,
      bayEastX: BAY_EAST_X,
      roads: ROADS,
      buildingGrid: BUILDING_GRID,
      lighthousePier: LIGHTHOUSE_PIER,
    });

    // Building interior must be blocked
    const sampleB = BUILDINGS[0];
    const bCell = grid.worldToCell(sampleB.x + sampleB.w / 2, sampleB.y + sampleB.h / 2);
    expect(grid.getCellCost(bCell.col, bCell.row)).toBe(NAV_BLOCKED);

    // Road center must have higher traversal cost than sidewalk
    const sampleRoad = ROADS[0];
    const rCell = grid.worldToCell(sampleRoad.x + sampleRoad.w / 2, sampleRoad.y + sampleRoad.h / 2);
    expect(grid.getCellCost(rCell.col, rCell.row)).toBe(NAV_ROAD);

    // Path across Harbour Row must reach destination and never step inside a building cell
    const start = LANDMARKS.gears_garage;
    const goal = LANDMARKS.weapon_shop;
    const path = grid.findPath(start.x, start.y, goal.x, goal.y, {
      preferSidewalk: true,
      maxExpanded: 900,
    });
    expect(path.length).toBeGreaterThan(2);
    for (const pt of path) {
      const c = grid.worldToCell(pt.x, pt.y);
      expect(grid.getCellCost(c.col, c.row)).not.toBe(NAV_BLOCKED);
    }

    // Confirm sidewalk cost constant < road cost constant
    expect(NAV_SIDEWALK).toBeLessThan(NAV_ROAD);
  });

  it('builds a TrafficGraph with intersections, two-way lanes, and alternating signals', () => {
    const graph = new TrafficGraph(ROADS);
    expect(graph.nodes.filter((n) => n.isIntersection).length).toBeGreaterThanOrEqual(20);
    expect(graph.edges.length).toBeGreaterThanOrEqual(60);

    // Verify signals alternate over a full cycle for an intersection-bound horizontal edge
    const hEdge = graph.edges.find((e) => {
      const target = graph.getNode(e.toNodeId);
      return e.orientation === 'h' && target?.isIntersection;
    });
    expect(hEdge).toBeDefined();
    let sawGreen = false;
    let sawRed = false;
    for (let t = 0; t < 16; t += 0.5) {
      if (graph.isGreenFor(hEdge!, t)) sawGreen = true;
      else sawRed = true;
    }
    expect(sawGreen && sawRed).toBe(true);

    // Verify roadblock site finder returns a valid avenue site ahead of the player
    const site = graph.findRoadblockSiteAhead(1400, 2480, 220, 0, 560);
    expect(site).not.toBeNull();
  });

  it('recycles entities through EntityPool and raises ambient caps in SpawnerSystem', () => {
    const pool = new EntityPool(() => ({ id: 0 }), 8);
    const a = pool.acquire();
    a.id = 42;
    pool.release(a);
    const b = pool.acquire();
    expect(b).toBe(a);
    expect(pool.allocatedCount).toBe(1);
    expect(pool.reusedCount).toBe(1);

    expect(MAX_AMBIENT_TRAFFIC).toBeGreaterThanOrEqual(16);
    expect(MAX_AMBIENT_PEDESTRIANS).toBeGreaterThanOrEqual(24);
  });

  it('staggers A* queries per tick and triggers reactive pedestrian flee/cower/call_police states', () => {
    const rng = new SeededRng(99);
    const collision = makeTestCollision();
    const navGrid = new NavGrid({
      worldWidth: WORLD_WIDTH,
      worldHeight: WORLD_HEIGHT,
      seaStartY: SEA_START_Y,
      bayEastX: BAY_EAST_X,
      roads: ROADS,
      buildingGrid: BUILDING_GRID,
      lighthousePier: LIGHTHOUSE_PIER,
    });
    const ai = new AiSystem(rng, collision, navGrid);
    const spawner = new SpawnerSystem(rng, collision, undefined, navGrid);

    const npcs: NpcEntity[] = [];
    const base = LANDMARKS.gears_garage;
    for (let i = 0; i < 16; i++) {
      const n = spawner.npcPool.acquire();
      n.id = i + 1;
      n.role = 'civilian';
      n.x = base.x + (i % 4) * 35;
      n.y = base.y + Math.floor(i / 4) * 35;
      n.prevX = n.x;
      n.prevY = n.y;
      n.targetX = n.x + 220;
      n.targetY = n.y + 180;
      n.aiTimer = 0;
      n.pathCooldown = 0;
      n.pedState = 'wander';
      npcs.push(n);
    }

    const reported = vi.fn();
    const player = makePlayer(base.x, base.y);

    // Budget must cap A* queries at <= 3 per update tick
    ai.update(1 / 60, 1.0, player, npcs, {
      onFireNpcBullet: () => {},
      onMeleeDamagePlayer: () => {},
      onPedestrianReportedCrime: reported,
    });
    expect(ai.lastTickPathQueries).toBeLessThanOrEqual(3);

    // Gunfire alerts civilians into flee / cower / call_police states
    const alertedCount = ai.alertPedestrians(npcs, base.x, base.y, 400, 'gunfire');
    expect(alertedCount).toBe(16);
    const states = new Set(npcs.map((n) => n.pedState));
    expect(states.has('flee')).toBe(true);
    expect(states.has('cower') || states.has('call_police')).toBe(true);

    // Force one witness to finish calling police -> triggers onPedestrianReportedCrime
    npcs[0].pedState = 'call_police';
    npcs[0].pedStateTimer = 0.01;
    npcs[0].callReported = false;
    ai.update(0.05, 1.1, player, npcs, {
      onFireNpcBullet: () => {},
      onMeleeDamagePlayer: () => {},
      onPedestrianReportedCrime: reported,
    });
    expect(reported).toHaveBeenCalledTimes(1);
  });

  it('deploys police roadblocks at Wanted Level 3+ and punctures tires on spike strips', () => {
    const rng = new SeededRng(321);
    const collision = makeTestCollision();
    const graph = new TrafficGraph(ROADS);
    const spawner = new SpawnerSystem(rng, collision, graph);
    const wanted = new WantedSystem(rng);
    const physics = new VehiclePhysicsSystem(rng, collision, graph);

    const player = makePlayer(1400, 2480);
    const vehicles: VehicleEntity[] = [];
    const npcs: NpcEntity[] = [];
    const spikeStrips: SpikeStripEntity[] = [];

    wanted.setLevel(3);
    const deploySpy = vi.fn((px: number, py: number, vx: number, vy: number) => {
      const site = graph.findRoadblockSiteAhead(px, py, vx, vy, 520);
      if (site) {
        spawner.spawnRoadblock(
          vehicles,
          npcs,
          spikeStrips,
          site.x,
          site.y,
          site.roadAngle,
          site.crossAngle,
          px,
          py
        );
      }
    });

    // Advance wanted timer past realistic initial dispatch delay so 3★ roadblock deploys
    for (let step = 0; step < 140; step++) {
      wanted.update(
        0.1,
        player,
        vehicles,
        npcs,
        {
          lockedHeat: true,
          onSirenChirp: () => {},
          onHeatCleared: () => {},
          onPlayerBusted: () => {},
          onSpawnPoliceCruiser: () => {},
          onSpawnPoliceOfficer: () => {},
          onDeployRoadblock: deploySpy,
        },
        spikeStrips
      );
    }

    expect(deploySpy).toHaveBeenCalled();
    expect(spikeStrips.length).toBeGreaterThanOrEqual(1);
    expect(vehicles.filter((v) => v.isRoadblock).length).toBeGreaterThanOrEqual(2);

    // Driving player vehicle over the spike strip punctures its tires
    const strip = spikeStrips[0];
    const car = spawner.spawnVehicle(vehicles, 'sports_coupe', strip.x, strip.y, 0, false);
    car.driverIsPlayer = true;
    car.vx = 220;
    car.vy = 0;

    const hitSpy = vi.fn();
    physics.update(
      1 / 60,
      player,
      { x: strip.x, y: strip.y, prevX: strip.x, prevY: strip.y, shake: 0, demoTime: 0 },
      3,
      vehicles,
      npcs,
      {
        isKeyHeld: () => false,
        onCrashAudio: () => {},
        onHitstop: () => {},
        onAddSkid: () => {},
        onSpawnParticle: () => {},
        onSpawnBurst: () => {},
        onDamageNpc: () => {},
        onAddWantedHeat: () => {},
        onSpikeStripHit: hitSpy,
      },
      1.0,
      spikeStrips
    );

    expect(strip.triggered).toBe(true);
    expect(car.tiresPopped).toBe(true);
    expect(hitSpy).toHaveBeenCalledWith(car);
  });
});
