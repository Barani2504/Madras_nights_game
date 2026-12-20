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
import { normalizeGlbMaterials } from '../render/modelRegistry';
import { validatePlacedCustomObject } from '../render/customWorldBuilder';
import * as THREE from 'three';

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
  isClosed?: boolean;
  boundaryEdges?: number;
  dimensionsMeters: { width: number; height: number; length: number };
  sha256: string;
  available: boolean;
}

interface ParsedGlb {
  gltf: {
    scene?: number;
    scenes?: Array<{ nodes?: number[] }>;
    nodes?: Array<{
      name?: string;
      mesh?: number;
      children?: number[];
      translation?: [number, number, number];
      rotation?: [number, number, number, number];
      scale?: [number, number, number];
      matrix?: number[];
    }>;
    meshes?: Array<{
      name?: string;
      primitives: Array<{
        attributes: Record<string, number>;
        indices?: number;
        mode?: number;
      }>;
    }>;
    accessors: Array<{
      bufferView?: number;
      byteOffset?: number;
      componentType: number;
      count: number;
      type: string;
      min?: number[];
      max?: number[];
    }>;
    bufferViews: Array<{
      buffer: number;
      byteOffset?: number;
      byteLength: number;
      byteStride?: number;
    }>;
  };
  bin: Buffer;
}

function parseGlbBinary(filePath: string): ParsedGlb {
  const buf = fs.readFileSync(filePath);
  expect(buf.subarray(0, 4).toString('ascii')).toBe('glTF');
  let offset = 12;
  let jsonStr = '';
  let bin = Buffer.alloc(0);
  while (offset < buf.length) {
    const chunkLen = buf.readUInt32LE(offset);
    const chunkType = buf.readUInt32LE(offset + 4);
    const chunk = buf.subarray(offset + 8, offset + 8 + chunkLen);
    if (chunkType === 0x4e4f534a) {
      jsonStr = chunk.toString('utf8');
    } else if (chunkType === 0x004e4942) {
      bin = chunk;
    }
    offset += 8 + chunkLen;
  }
  return { gltf: JSON.parse(jsonStr), bin };
}

function readVec3Positions(parsed: ParsedGlb, accIdx: number): Float32Array {
  const acc = parsed.gltf.accessors[accIdx];
  const out = new Float32Array(acc.count * 3);
  if (acc.bufferView === undefined) return out;
  const bv = parsed.gltf.bufferViews[acc.bufferView];
  const base = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
  const stride = bv.byteStride ?? 12;
  for (let i = 0; i < acc.count; i++) {
    const p = base + i * stride;
    out[i * 3] = parsed.bin.readFloatLE(p);
    out[i * 3 + 1] = parsed.bin.readFloatLE(p + 4);
    out[i * 3 + 2] = parsed.bin.readFloatLE(p + 8);
  }
  return out;
}

function readScalarIndices(parsed: ParsedGlb, accIdx: number): Uint32Array {
  const acc = parsed.gltf.accessors[accIdx];
  const out = new Uint32Array(acc.count);
  if (acc.bufferView === undefined) return out;
  const bv = parsed.gltf.bufferViews[acc.bufferView];
  const base = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
  const elemSize = acc.componentType === 5125 ? 4 : acc.componentType === 5123 ? 2 : 1;
  const stride = bv.byteStride ?? elemSize;
  for (let i = 0; i < acc.count; i++) {
    const p = base + i * stride;
    out[i] =
      acc.componentType === 5125
        ? parsed.bin.readUInt32LE(p)
        : acc.componentType === 5123
          ? parsed.bin.readUInt16LE(p)
          : parsed.bin.readUInt8(p);
  }
  return out;
}

function getNodeLocalMatrix4(node: NonNullable<ParsedGlb['gltf']['nodes']>[number]): THREE.Matrix4 {
  const m = new THREE.Matrix4();
  if (node.matrix && node.matrix.length === 16) {
    m.fromArray(node.matrix);
    return m;
  }
  const t = new THREE.Vector3(...(node.translation ?? [0, 0, 0]));
  const q = new THREE.Quaternion(...(node.rotation ?? [0, 0, 0, 1]));
  const s = new THREE.Vector3(...(node.scale ?? [1, 1, 1]));
  m.compose(t, q, s);
  return m;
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
  }, 30000);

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
    expect(wpnEquipped.has('wpn_pack_pistol')).toBe(true);
    expect(wpnEquipped.has('wpn_pack_1')).toBe(true);
    expect(wpnEquipped.has('wpn_pack_2')).toBe(true);
    expect(wpnEquipped.has('wpn_pack_3')).toBe(true);
    expect(wpnEquipped.has('wpn_pack_4')).toBe(true);
    // Legacy fantasy & WWII weapon models must not be equipped in Contemporary Greater Chennai
    expect(wpnEquipped.has('wpn_tommy_gun')).toBe(false);
    expect(wpnEquipped.has('wpn_mp40')).toBe(false);
    expect(wpnEquipped.has('wpn_vickers_mg')).toBe(false);
    expect(wpnEquipped.has('wpn_persian_sword')).toBe(false);
    expect(wpnEquipped.has('wpn_rlyeh_dagger')).toBe(false);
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

  it('validates every GLB in custom_manifest.json: finite AABB, closed boundary edges, <=3x footprint, grounded wheel Y', () => {
    const manifest = JSON.parse(fs.readFileSync(CUSTOM_MANIFEST_PATH, 'utf8')) as {
      assets: Record<string, CustomManifestEntry>;
    };
    const entries = Object.values(manifest.assets);
    expect(entries.length).toBeGreaterThanOrEqual(70);

    const tmpVec = new THREE.Vector3();

    for (const entry of entries) {
      const lod0Path = path.join(PUBLIC_DIR, entry.url.replace(/^\//, ''));
      const parsed = parseGlbBinary(lod0Path);
      const nodes = parsed.gltf.nodes ?? [];
      const meshes = parsed.gltf.meshes ?? [];
      const sceneRoots =
        parsed.gltf.scenes?.[parsed.gltf.scene ?? 0]?.nodes ??
        (nodes.length > 0 ? [0] : []);

      let globalMinX = Infinity, globalMinY = Infinity, globalMinZ = Infinity;
      let globalMaxX = -Infinity, globalMaxY = -Infinity, globalMaxZ = -Infinity;
      const wheelMinYs: Array<{ name: string; minY: number }> = [];
      let totalBoundaryEdges = 0;

      const declaredMax = Math.max(
        entry.dimensionsMeters.width,
        entry.dimensionsMeters.height,
        entry.dimensionsMeters.length,
        0.01
      );

      const walk = (ni: number, parentMat: THREE.Matrix4) => {
        const node = nodes[ni];
        if (!node) return;
        const wm = parentMat.clone().multiply(getNodeLocalMatrix4(node));
        const nName = (node.name ?? '').toLowerCase();

        if (node.mesh !== undefined) {
          const mesh = meshes[node.mesh];
          let meshMinX = Infinity, meshMinY = Infinity, meshMinZ = Infinity;
          let meshMaxX = -Infinity, meshMaxY = -Infinity, meshMaxZ = -Infinity;

          for (const pr of mesh?.primitives ?? []) {
            if ((pr.mode ?? 4) !== 4 || pr.attributes.POSITION === undefined) continue;
            const posAcc = parsed.gltf.accessors[pr.attributes.POSITION];
            // (a) No NaN/Inf in accessor bounds
            for (const bound of [posAcc.min, posAcc.max]) {
              if (bound) {
                for (const c of bound) {
                  expect(Number.isFinite(c), `${entry.id} accessor bound NaN`).toBe(true);
                }
              }
            }

            const pos = readVec3Positions(parsed, pr.attributes.POSITION);
            for (let i = 0; i < pos.length; i += 3) {
              expect(Number.isFinite(pos[i]), `${entry.id} pos.x NaN`).toBe(true);
              expect(Number.isFinite(pos[i + 1]), `${entry.id} pos.y NaN`).toBe(true);
              expect(Number.isFinite(pos[i + 2]), `${entry.id} pos.z NaN`).toBe(true);
              tmpVec.set(pos[i], pos[i + 1], pos[i + 2]).applyMatrix4(wm);
              if (tmpVec.x < meshMinX) meshMinX = tmpVec.x;
              if (tmpVec.y < meshMinY) meshMinY = tmpVec.y;
              if (tmpVec.z < meshMinZ) meshMinZ = tmpVec.z;
              if (tmpVec.x > meshMaxX) meshMaxX = tmpVec.x;
              if (tmpVec.y > meshMaxY) meshMaxY = tmpVec.y;
              if (tmpVec.z > meshMaxZ) meshMaxZ = tmpVec.z;
            }

            // (b) Boundary-edge check strictly when manifest declares `isClosed: true`
            if (entry.isClosed === true && pr.indices !== undefined) {
              const idx = readScalarIndices(parsed, pr.indices);
              const diag = Math.hypot(
                Math.max(0, meshMaxX - meshMinX),
                Math.max(0, meshMaxY - meshMinY),
                Math.max(0, meshMaxZ - meshMinZ)
              );
              const tol = Math.min(1e-2, Math.max(1e-4, diag * 0.0003));
              const vertMap = new Map<string, number>();
              const canonIds = new Int32Array(pos.length / 3);
              let nextId = 0;
              for (let vi = 0; vi < canonIds.length; vi++) {
                const key = `${Math.round(pos[vi * 3] / tol)},${Math.round(pos[vi * 3 + 1] / tol)},${Math.round(pos[vi * 3 + 2] / tol)}`;
                let cid = vertMap.get(key);
                if (cid === undefined) {
                  cid = nextId++;
                  vertMap.set(key, cid);
                }
                canonIds[vi] = cid;
              }
              const edgeCounts = new Map<string, number>();
              for (let ti = 0; ti + 2 < idx.length; ti += 3) {
                const a = canonIds[idx[ti]];
                const b = canonIds[idx[ti + 1]];
                const c = canonIds[idx[ti + 2]];
                if (a === b || b === c || a === c) continue;
                for (const [u, v] of [[a, b], [b, c], [c, a]]) {
                  const ek = u < v ? `${u}:${v}` : `${v}:${u}`;
                  edgeCounts.set(ek, (edgeCounts.get(ek) ?? 0) + 1);
                }
              }
              for (const cnt of edgeCounts.values()) {
                if (cnt === 1) totalBoundaryEdges++;
              }
            }
          }

          if (Number.isFinite(meshMinX)) {
            // (c) No mesh AABB exceeds 3x declared footprint
            const mw = meshMaxX - meshMinX;
            const mh = meshMaxY - meshMinY;
            const ml = meshMaxZ - meshMinZ;
            expect(
              Math.max(mw, mh, ml),
              `${entry.id}/${node.name} exceeds 3x declared footprint`
            ).toBeLessThanOrEqual(declaredMax * 3.0 + 0.05);

            globalMinX = Math.min(globalMinX, meshMinX);
            globalMinY = Math.min(globalMinY, meshMinY);
            globalMinZ = Math.min(globalMinZ, meshMinZ);
            globalMaxX = Math.max(globalMaxX, meshMaxX);
            globalMaxY = Math.max(globalMaxY, meshMaxY);
            globalMaxZ = Math.max(globalMaxZ, meshMaxZ);

            if (entry.category === 'vehicle' && nName.startsWith('wheel_')) {
              wheelMinYs.push({ name: nName, minY: meshMinY });
            }
          }
        }

        for (const ch of node.children ?? []) {
          walk(ch, wm);
        }
      };

      const identity = new THREE.Matrix4();
      for (const r of sceneRoots) walk(r, identity);

      expect(Number.isFinite(globalMinX), `${entry.id} finite minX`).toBe(true);
      expect(Number.isFinite(globalMaxY), `${entry.id} finite maxY`).toBe(true);

      if (entry.isClosed === true) {
        expect(totalBoundaryEdges, `${entry.id} closed mesh boundary edges`).toBe(0);
      }

      // (d) Every vehicle wheel node's bottom Y must be within 0.05 m of the vehicle/chassis bottom
      if (entry.category === 'vehicle' && wheelMinYs.length > 0) {
        for (const w of wheelMinYs) {
          expect(
            Math.abs(w.minY - globalMinY),
            `${entry.id} ${w.name} bottom Y (${w.minY.toFixed(3)}m) vs base (${globalMinY.toFixed(3)}m)`
          ).toBeLessThanOrEqual(0.05);
        }
      }
    }
  }, 60000);

  it('hardens GLB materials (colorSpace, wrap, transparency, polygonOffset) and excludes oversized/near-plane slabs', () => {
    const grp = new THREE.Group();
    const geo = new THREE.BoxGeometry(10, 10, 10);
    const makeTex = () => {
      const t = new THREE.Texture();
      t.colorSpace = THREE.NoColorSpace;
      return t;
    };

    const decalMat = new THREE.MeshStandardMaterial({
      name: 'shop_logo_decal',
      map: makeTex(),
      aoMap: makeTex(),
      transparent: true,
      opacity: 0.9,
      depthWrite: true,
    });
    const wallMat = new THREE.MeshStandardMaterial({
      name: 'temple_wall_brick',
      map: makeTex(),
      normalMap: makeTex(),
      roughnessMap: makeTex(),
      metalnessMap: makeTex(),
      aoMap: makeTex(),
      transparent: false,
      depthWrite: false,
    });
    const foliageMat = new THREE.MeshStandardMaterial({
      name: 'palm_leaf_foliage',
      transparent: true,
      opacity: 0.95,
    });
    const glassMat = new THREE.MeshStandardMaterial({
      name: 'window_glass',
      transparent: true,
      opacity: 0.92,
      depthWrite: true,
    });

    const mDecal = new THREE.Mesh(geo, decalMat);
    const mWall = new THREE.Mesh(geo, wallMat);
    const mLeaf = new THREE.Mesh(geo, foliageMat);
    const mGlass = new THREE.Mesh(geo, glassMat);
    grp.add(mDecal, mWall, mLeaf, mGlass);

    normalizeGlbMaterials(grp, false, { isBuilding: true });

    expect(decalMat.map?.colorSpace).toBe(THREE.SRGBColorSpace);
    expect(decalMat.aoMap?.colorSpace).toBe(THREE.NoColorSpace);
    expect(decalMat.map?.wrapS).toBe(THREE.ClampToEdgeWrapping);
    expect(decalMat.depthWrite).toBe(false);
    expect(decalMat.alphaTest).toBeCloseTo(0.01);
    expect(decalMat.polygonOffset).toBe(true);
    expect(decalMat.polygonOffsetFactor).toBe(-1);
    expect(decalMat.polygonOffsetUnits).toBe(-1);

    expect(wallMat.map?.wrapS).toBe(THREE.RepeatWrapping);
    expect(wallMat.depthWrite).toBe(true);
    expect(wallMat.depthTest).toBe(true);
    expect(wallMat.polygonOffset).toBe(false);
    expect(wallMat.aoMap?.colorSpace).toBe(THREE.NoColorSpace);
    expect(wallMat.normalMap?.colorSpace).toBe(THREE.NoColorSpace);
    expect(wallMat.roughnessMap?.colorSpace).toBe(THREE.NoColorSpace);
    expect(wallMat.metalnessMap?.colorSpace).toBe(THREE.NoColorSpace);

    expect(foliageMat.alphaTest).toBeCloseTo(0.5);
    expect(foliageMat.depthWrite).toBe(false);
    expect(glassMat.depthWrite).toBe(false);
    expect(glassMat.transparent).toBe(true);
    expect(glassMat.alphaTest).toBe(0);
    expect(glassMat.opacity).toBeLessThanOrEqual(0.55);
    expect(mGlass.renderOrder).toBeGreaterThanOrEqual(3);

    // Oversized slab validation excludes >2x footprint meshes
    const giant = new THREE.Mesh(new THREE.BoxGeometry(1000, 50, 1000));
    const samplePlacement = CUSTOM_WORLD_PLACEMENTS[0];
    const check = validatePlacedCustomObject(giant, samplePlacement, {
      width: 10,
      height: 10,
      length: 10,
    });
    expect(check.valid).toBe(false);
    expect(check.reason).toContain('2x');
  });
});
