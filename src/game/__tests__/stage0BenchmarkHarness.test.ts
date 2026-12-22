import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { decodeRoadsLayer, parseMng1Binary } from '../world/chennaiGeoLoader';
import {
  BENCHMARK_SCENARIOS,
  BenchmarkSampleBuffer,
  computePercentile,
  computeRegressionPct,
  createBenchmarkCameraPoseScratch,
  getBenchmarkScenario,
  isRegressionOverThreshold,
  parseBenchmarkConfig,
  sampleBenchmarkCameraPose,
  serializeBenchmarkReport,
  summarizeBenchmarkSamples,
} from '../bench/benchmarkHarness';
import { hexToRgbTuple, scaleRgbCss } from '../render/faceTextures';
import { SeededRng } from '../rng';
import type { NpcEntity, VehicleEntity, WorldCollision } from '../simTypes';
import { NavGrid } from '../systems/navGrid';
import { SpawnerSystem } from '../systems/spawner';
import { TrafficGraph } from '../systems/trafficGraph';
import {
  BAY_EAST_X,
  BUILDING_GRID,
  SEA_START_Y,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from '../worldData';

function createTestCollision(): WorldCollision {
  const collidesBuilding = (x: number, y: number, r: number): boolean => {
    const pad = r + 40;
    const near = BUILDING_GRID.queryRect(x - pad, y - pad, pad * 2, pad * 2);
    for (let i = 0; i < near.length; i++) {
      const b = near[i];
      if (x + r > b.x && x - r < b.x + b.w && y + r > b.y && y - r < b.y + b.h) return true;
    }
    return false;
  };
  return {
    buildingGrid: BUILDING_GRID,
    collidesBuilding,
    isBlockedForFoot: (x, y, r) =>
      x < 120 || x > BAY_EAST_X - 20 || y < 140 || y > SEA_START_Y - 12 || collidesBuilding(x, y, r),
    isBlockedForVehicle: (x, y, r) =>
      x < 120 || x > BAY_EAST_X - 20 || y < 140 || y > SEA_START_Y - 12 || collidesBuilding(x, y, r),
    findSafeSpotNear: (x, y) => {
      if (!collidesBuilding(x, y, 16)) return { x, y };
      for (let d = 24; d <= 180; d += 24) {
        if (!collidesBuilding(x + d, y, 16)) return { x: x + d, y };
        if (!collidesBuilding(x - d, y, 16)) return { x: x - d, y };
        if (!collidesBuilding(x, y + d, 16)) return { x, y: y + d };
        if (!collidesBuilding(x, y - d, 16)) return { x, y: y - d };
      }
      return { x, y };
    },
  };
}

describe('Stage 0 Deterministic Benchmark Harness (?bench=1)', () => {
  it('parses URL benchmark parameters cleanly with safe defaults and clamping', () => {
    const off = parseBenchmarkConfig('');
    expect(off.enabled).toBe(false);

    const def = parseBenchmarkConfig('?bench=1');
    expect(def.enabled).toBe(true);
    expect(def.tiers).toEqual(['low', 'medium', 'high']);
    expect(def.scenarios.length).toBe(BENCHMARK_SCENARIOS.length);
    expect(def.seed).toBe(1987);
    expect(def.autoRun).toBe(true);

    const custom = parseBenchmarkConfig(
      '?bench=1&tier=all&scenarios=foot,npc_200,veh_80&frames=120&warmup=20&seed=42&autorun=0'
    );
    expect(custom.tiers).toEqual(['low', 'medium', 'high', 'ultra']);
    expect(custom.scenarios).toEqual(['foot', 'npc_200', 'veh_80']);
    expect(custom.measureFrames).toBe(120);
    expect(custom.warmupFrames).toBe(20);
    expect(custom.seed).toBe(42);
    expect(custom.autoRun).toBe(false);
  });

  it('samples deterministic finite camera poses for foot, car, and flyover paths without allocations', () => {
    const poseA = createBenchmarkCameraPoseScratch();
    const poseB = createBenchmarkCameraPoseScratch();

    for (const pathId of ['foot', 'car', 'flyover'] as const) {
      sampleBenchmarkCameraPose(pathId, 0.37, poseA);
      sampleBenchmarkCameraPose(pathId, 0.37, poseB);
      expect(poseA).toEqual(poseB);
      expect(Number.isFinite(poseA.eyeX)).toBe(true);
      expect(Number.isFinite(poseA.eyeY)).toBe(true);
      expect(Number.isFinite(poseA.eyeZ)).toBe(true);
      expect(poseA.eyeY).toBeGreaterThan(10);
      expect(poseA.fov).toBeGreaterThanOrEqual(50);
      expect(poseA.fov).toBeLessThanOrEqual(75);
    }

    // Flyover sits significantly higher than street-level foot walk
    sampleBenchmarkCameraPose('foot', 0.5, poseA);
    sampleBenchmarkCameraPose('flyover', 0.5, poseB);
    expect(poseB.eyeY).toBeGreaterThan(poseA.eyeY * 4);
  });

  it('computes exact avg, p95, FPS, and >10% regression flags using zero-GC buffers', () => {
    expect(computePercentile([10, 20, 30, 40, 50], 5, 50)).toBe(30);
    expect(computePercentile([10, 20, 30, 40, 50], 5, 95)).toBeCloseTo(48, 3);

    const buf = new BenchmarkSampleBuffer(20);
    for (let i = 1; i <= 20; i++) {
      buf.push(i, i * 0.1);
    }
    const summary = buf.summarize();
    expect(summary.sampleCount).toBe(20);
    expect(summary.avgFrameMs).toBeCloseTo(10.5, 2);
    expect(summary.p95FrameMs).toBeCloseTo(19.05, 2);
    expect(summary.avgCpuSimMs).toBeCloseTo(1.05, 2);
    expect(summary.fps).toBeCloseTo(95.2, 1);

    const direct = summarizeBenchmarkSamples([16, 16, 16, 32], [1, 1, 2, 4], 4);
    expect(direct.avgFrameMs).toBe(20);
    expect(computeRegressionPct(10, 11.2)).toBe(12);
    expect(isRegressionOverThreshold(10, 11.2, 10)).toBe(true);
    expect(isRegressionOverThreshold(10, 10.8, 10)).toBe(false);
  });

  it('serializes benchmark JSON reports cleanly and exposes all 50/100/200 NPC & 20/40/80 vehicle scenarios', () => {
    const ids = BENCHMARK_SCENARIOS.map((s) => s.id);
    expect(ids).toEqual([
      'foot',
      'car',
      'flyover',
      'npc_50',
      'npc_100',
      'npc_200',
      'veh_20',
      'veh_40',
      'veh_80',
      'full_city_overview',
      'george_town_dense',
    ]);
    expect(getBenchmarkScenario('npc_200').targetNpcs).toBe(200);
    expect(getBenchmarkScenario('veh_80').targetVehicles).toBe(80);

    const json = serializeBenchmarkReport({
      schemaVersion: 1,
      app: 'Marina Nights',
      stage: 'stage0_baseline',
      generatedAtIso: '2026-12-10T00:00:00.000Z',
      seed: 1987,
      viewport: { width: 1280, height: 720, dpr: 1 },
      isSoftwareGl: false,
      userAgent: 'vitest',
      rows: [],
    });
    const parsed = JSON.parse(json);
    expect(parsed.schemaVersion).toBe(1);
    expect(parsed.app).toBe('Marina Nights');
  });

  it('deterministically populates exact 200 NPCs and 80 vehicles via SpawnerSystem with zero Math.random()', () => {
    const collision = createTestCollision();
    const navGrid = new NavGrid({
      worldWidth: WORLD_WIDTH,
      worldHeight: WORLD_HEIGHT,
      seaStartY: SEA_START_Y,
      bayEastX: BAY_EAST_X,
      roads: [],
      buildingGrid: BUILDING_GRID,
    });
    const rawBuf = fs.readFileSync(path.join(process.cwd(), 'public', 'geo', 'roads.bin'));
    const allOsmRoads = decodeRoadsLayer(parseMng1Binary(rawBuf.buffer, rawBuf.byteOffset, rawBuf.byteLength));
    const trafficGraph = TrafficGraph.fromOsmRoads(
      allOsmRoads.filter((r) => r.points[0] > 300 && r.points[0] < 10_000 && r.points[1] > 300 && r.points[1] < 20_000),
      1.35
    );
    const spawnerA = new SpawnerSystem(new SeededRng(1987), collision, trafficGraph, navGrid);
    const spawnerB = new SpawnerSystem(new SeededRng(1987), collision, trafficGraph, navGrid);

    const footScen = getBenchmarkScenario('foot');
    const vehA: VehicleEntity[] = [];
    const npcA: NpcEntity[] = [];
    const resA = spawnerA.populateBenchmarkEntities(
      vehA,
      npcA,
      footScen.focusX,
      footScen.focusY,
      200,
      80,
      1987
    );

    const vehB: VehicleEntity[] = [];
    const npcB: NpcEntity[] = [];
    const resB = spawnerB.populateBenchmarkEntities(
      vehB,
      npcB,
      footScen.focusX,
      footScen.focusY,
      200,
      80,
      1987
    );

    expect(resA.spawnedNpcs).toBe(200);
    expect(resA.spawnedVehicles).toBe(80);
    expect(npcA.length).toBe(200);
    expect(vehA.length).toBe(80);

    // Exact deterministic positions across runs
    expect(npcA[0].x).toBe(npcB[0].x);
    expect(npcA[0].y).toBe(npcB[0].y);
    expect(vehA[0].x).toBe(vehB[0].x);
    expect(vehA[0].y).toBe(vehB[0].y);
  });

  it('keeps extracted faceTextures RGB helpers deterministic', () => {
    expect(hexToRgbTuple('#b8825e')).toEqual([184, 130, 94]);
    expect(hexToRgbTuple('#fff')).toEqual([255, 255, 255]);
    expect(scaleRgbCss([100, 150, 200], 0.5)).toBe('rgb(50,75,100)');
    expect(scaleRgbCss([100, 150, 200], 1, 0.5)).toBe('rgba(100,150,200,0.50)');
  });
});
