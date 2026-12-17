import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ALL_CUSTOM_VEHICLE_ASSET_IDS,
  ALL_CUSTOM_WEAPON_ASSET_IDS,
  isCustomTwoWheelerAsset,
  resolveCustomVehicleCandidates,
  resolveCustomWeaponAssetId,
  resolveNpcGlbCandidates,
} from '../render/customAssetMapping';
import {
  createInitialTrainState,
  getRailwayDeckElevation,
  resolveTrainCollisions,
  stepTrainSimulation,
} from '../systems/trainSimulation';
import type { PlayerState, VehicleEntity } from '../simTypes';
import {
  ALL_CUSTOM_BUILDING_ASSET_IDS,
  buildCustomWorldCollisionRects,
  CUSTOM_WORLD_PLACEMENTS,
  RAIL_CORRIDOR_X,
  RAIL_STATION_STOP_Y,
  resolveBuildingCustomAssignment,
} from '../world/madrasCustomWorld';
import { getBaseTerrainHeight, isInCooumRiverWater } from '../world/terrainHeight';
import { BUILDINGS, PROCEDURAL_BUILDINGS, ROADS } from '../worldData';

const ROOT = process.cwd();
const SOURCE_MODELS_DIR = path.join(ROOT, '3d models');
const PUBLIC_DIR = path.join(ROOT, 'public');
const CUSTOM_MANIFEST_PATH = path.join(PUBLIC_DIR, 'models', 'custom_manifest.json');

interface CustomManifestEntry {
  id: string;
  category: string;
  sourceFile: string;
  url: string;
  lod1Url: string | null;
  scale: number;
  trianglesLod0: number;
  trianglesLod1: number;
  dimensionsMeters: { width: number; height: number; length: number };
  sha256: string;
  available: boolean;
}

describe('Custom 3D Models Pipeline, Madras World Integration & Live Train Simulation', () => {
  it('compiles all 28 source .glb files from 3d models/ into valid GLB binaries in public/models/custom/', () => {
    expect(fs.existsSync(CUSTOM_MANIFEST_PATH)).toBe(true);
    const manifest = JSON.parse(fs.readFileSync(CUSTOM_MANIFEST_PATH, 'utf8')) as {
      version: number;
      unitsPerMeter: number;
      sourceCount: number;
      assets: Record<string, CustomManifestEntry>;
    };

    const manifestSources = new Set(
      Object.values(manifest.assets).map((entry) => entry.sourceFile)
    );
    expect(manifest.sourceCount).toBeGreaterThanOrEqual(28);
    expect(manifestSources.size).toBeGreaterThanOrEqual(28);

    // When raw authoring sources are present locally in `3d models/`, verify every single one is compiled
    if (fs.existsSync(SOURCE_MODELS_DIR)) {
      const sourceGlbs = fs
        .readdirSync(SOURCE_MODELS_DIR)
        .filter((f) => f.toLowerCase().endsWith('.glb'))
        .sort();
      expect(sourceGlbs.length).toBeGreaterThanOrEqual(28);
      for (const srcFile of sourceGlbs) {
        expect(manifestSources.has(srcFile)).toBe(true);
      }
    }

    const entries = Object.values(manifest.assets);
    expect(entries.length).toBeGreaterThanOrEqual(70);
    for (const entry of entries) {
      expect(entry.available).toBe(true);
      expect(entry.scale).toBe(13.5);
      expect(entry.trianglesLod0).toBeGreaterThan(0);

      const lod0Path = path.join(PUBLIC_DIR, entry.url.replace(/^\//, ''));
      expect(fs.existsSync(lod0Path)).toBe(true);
      const buf = fs.readFileSync(lod0Path);
      expect(buf.subarray(0, 4).toString('ascii')).toBe('glTF');
      const sha = crypto.createHash('sha256').update(buf).digest('hex');
      expect(sha).toBe(entry.sha256);

      if (entry.lod1Url) {
        const lod1Path = path.join(PUBLIC_DIR, entry.lod1Url.replace(/^\//, ''));
        expect(fs.existsSync(lod1Path)).toBe(true);
        const l1Buf = fs.readFileSync(lod1Path);
        expect(l1Buf.subarray(0, 4).toString('ascii')).toBe('glTF');
      }
    }
  });

  it('maps every custom vehicle, police character, and weapon asset deterministically', () => {
    const seenVehs = new Set<string>();
    const kinds = ['sports_coupe', 'police_cruiser', 'auto_rickshaw', 'taxi', 'rusty_sedan', 'scooter'] as const;
    for (const k of kinds) {
      for (let seed = 0; seed < 24; seed++) {
        const cands = resolveCustomVehicleCandidates(k, seed, 'ambassador');
        for (const c of cands) seenVehs.add(c);
      }
    }
    for (const id of ALL_CUSTOM_VEHICLE_ASSET_IDS) {
      expect(seenVehs.has(id)).toBe(true);
    }

    expect(isCustomTwoWheelerAsset('veh_police_harley')).toBe(true);
    expect(isCustomTwoWheelerAsset('veh_raider_moto')).toBe(true);
    expect(isCustomTwoWheelerAsset('veh_porsche_992')).toBe(false);

    expect(resolveNpcGlbCandidates('police')[0]).toBe('char_police_fuse');

    const wpnEquipped = new Set<string>();
    for (let s = 0; s < 20; s++) {
      for (const w of ['pipe', 'pistol', 'smg', 'shotgun'] as const) {
        const id1 = resolveCustomWeaponAssetId(w, 'kai', s);
        const id2 = resolveCustomWeaponAssetId(w, 'police', s);
        const id3 = resolveCustomWeaponAssetId(w, 'kai_stealth', s);
        if (id1) wpnEquipped.add(id1);
        if (id2) wpnEquipped.add(id2);
        if (id3) wpnEquipped.add(id3);
      }
    }
    expect(wpnEquipped.has('wpn_tommy_gun')).toBe(true);
    expect(wpnEquipped.has('wpn_mp40')).toBe(true);
    expect(wpnEquipped.has('wpn_vickers_mg')).toBe(true);
    expect(wpnEquipped.has('wpn_persian_sword')).toBe(true);
    expect(wpnEquipped.has('wpn_rlyeh_dagger')).toBe(true);
    expect(wpnEquipped.has('wpn_pack_pistol')).toBe(true);
    expect(ALL_CUSTOM_WEAPON_ASSET_IDS.length).toBe(17);
  });

  it('places all custom landmarks/buildings/bridges/tunnel cleanly with aligned snaps and upgrades map buildings', () => {
    const placedIds = new Set(CUSTOM_WORLD_PLACEMENTS.map((p) => p.assetId));
    expect(placedIds.has('env_hindu_temple')).toBe(true);
    expect(placedIds.has('env_old_residential')).toBe(true);
    expect(placedIds.has('env_road_tunnel')).toBe(true);
    expect(placedIds.has('env_bridge_arch')).toBe(true);
    expect(placedIds.has('env_train_track_yard')).toBe(true);
    expect(placedIds.has('env_dao_train_station')).toBe(true);
    expect(placedIds.has('env_dao_gas_station')).toBe(true);

    const customRects = buildCustomWorldCollisionRects();
    expect(customRects.length).toBeGreaterThanOrEqual(20);

    for (const b of BUILDINGS) {
      if (!b.id.startsWith('custom_glb_')) continue;
      const cx = b.x + b.w * 0.5;
      const cy = b.y + b.h * 0.5;
      expect(isInCooumRiverWater(cx, cy, 10)).toBe(false);
      for (const r of ROADS) {
        const overlaps =
          b.x < r.x + r.w && b.x + b.w > r.x && b.y < r.y + r.h && b.y + b.h > r.y;
        expect(overlaps).toBe(false);
      }
    }

    const tunnel = CUSTOM_WORLD_PLACEMENTS.find((p) => p.id === 'tunnel_chintadripet');
    expect(tunnel?.scaleX).toBe(0.5);

    const modBridgeParts = CUSTOM_WORLD_PLACEMENTS.filter((p) => p.id.startsWith('mod_bridge_'));
    expect(modBridgeParts.length).toBe(5);
    const firstAbsY = modBridgeParts[0]?.absoluteY;
    for (const mb of modBridgeParts) {
      expect(mb.absoluteY).toBe(firstAbsY);
      expect(isInCooumRiverWater(mb.x, mb.z, 20)).toBe(false);
    }

    // Every procedural building lot maps cleanly to a grounded, street-aligned custom 3D GLB building
    const usedBldAssets = new Set<string>();
    for (let i = 0; i < PROCEDURAL_BUILDINGS.length; i++) {
      const assign = resolveBuildingCustomAssignment(PROCEDURAL_BUILDINGS[i], ROADS, i);
      expect(ALL_CUSTOM_BUILDING_ASSET_IDS.includes(assign.assetId)).toBe(true);
      expect(assign.yOffset).toBeLessThanOrEqual(0);
      expect(assign.scaleX).toBeGreaterThan(0.2);
      expect(assign.scaleZ).toBeGreaterThan(0.2);
      usedBldAssets.add(assign.assetId);
    }
    expect(usedBldAssets.size).toBeGreaterThanOrEqual(12);
  });

  it('simulates live electric train motion, Cooum river trestle climb, station stop & impacts', () => {
    expect(getRailwayDeckElevation(6260)).toBeGreaterThan(45);
    expect(getRailwayDeckElevation(2000)).toBeCloseTo(
      Math.max(2, getBaseTerrainHeight(RAIL_CORRIDOR_X, 2000) + 0.5),
      2
    );

    const train = createInitialTrainState();
    let horns = 0;
    let arrivedStation = false;

    for (let i = 0; i < 600; i++) {
      stepTrainSimulation(0.05, train, 1.0, {
        onTrainHorn: () => {
          horns++;
        },
        onStationArrive: () => {
          arrivedStation = true;
        },
      });
      if (arrivedStation) break;
    }

    expect(arrivedStation).toBe(true);
    expect(train.stationStoppedAt).toBe(true);
    expect(Math.abs(train.y - RAIL_STATION_STOP_Y)).toBeLessThan(1);
    expect(horns).toBeGreaterThan(0);

    // Collision test: car parked directly on the tracks is knocked laterally with impact damage
    const mockCar: VehicleEntity = {
      id: 99,
      kind: 'sports_coupe',
      x: RAIL_CORRIDOR_X + 4,
      y: train.y,
      prevX: RAIL_CORRIDOR_X + 4,
      prevY: train.y,
      vx: 0,
      vy: 0,
      angle: 0,
      prevAngle: 0,
      hp: 120,
      maxHp: 120,
      isTraffic: false,
      isPolice: false,
      driverIsPlayer: true,
      airTimer: 0,
      hitFlash: 0,
      sirenPhase: 0,
      aiLaneDir: 1,
      aiTurnCooldown: 0,
    };
    const mockPlayer: PlayerState = {
      x: 500,
      y: 500,
      prevX: 500,
      prevY: 500,
      vx: 0,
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
      vehicleId: 99,
      walkCycle: 0,
    };

    train.speedY = 420;
    let crashed = false;
    resolveTrainCollisions(train, [mockCar], mockPlayer, {
      onCrashImpact: () => {
        crashed = true;
      },
    });
    expect(crashed).toBe(true);
    expect(Math.abs(mockCar.x - RAIL_CORRIDOR_X)).toBeGreaterThan(25);
    expect(mockCar.hp).toBeLessThan(120);
  });
});
