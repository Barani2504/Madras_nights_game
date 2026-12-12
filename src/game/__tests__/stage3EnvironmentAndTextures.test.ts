import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { validateManifestLicenseAndContract } from '../render/assetCatalog';
import type { ModelManifest } from '../render/modelRegistry';
import { QUALITY_PRESET_SPECS, resolveQualityPreset } from '../render/qualityPresets';
import {
  computeTerrainVertexSplatColor,
  createTerrainDetailMaps,
} from '../render/terrainDetailMaterial';
import {
  computeMipStreamTier,
  estimateTextureBytes,
  TextureBudgetManager,
} from '../render/textureBudget';
import type { BuildingRect } from '../types';
import {
  computeChunkLodPlan,
  createChunkLodPlanScratch,
  evaluateChunkLodTier,
} from '../world/chunkLod';
import { generateChunkEnvironmentProps } from '../world/chunkProps';
import { generateExpandedMadrasCity } from '../world/cityGenerator';
import { generateChunkModularBuildings } from '../world/modularBuildings';
import { getTerrainSurfaceKind, type TerrainSurfaceKind } from '../world/terrainHeight';
import { CHUNK_SIZE_WU, chunkKeyAtWorldPos } from '../world/worldCoords';

describe('Stage 3: Chunk LOD & HLOD Skyline Planner', () => {
  it('assigns LOD0 / LOD1 / LOD2 (HLOD) / LOD3 (Culled) based on distance and modularDetailEnabled', () => {
    expect(evaluateChunkLodTier(0, 2, 3, true)).toBe(0);
    expect(evaluateChunkLodTier(1, 2, 3, true)).toBe(0);
    expect(evaluateChunkLodTier(2, 2, 3, true)).toBe(1);
    expect(evaluateChunkLodTier(3, 2, 3, true)).toBe(2);
    expect(evaluateChunkLodTier(4, 2, 3, true)).toBe(3);

    // Low / SoftGL disables LOD0 modular detail and caps HLOD at loadRadius
    expect(evaluateChunkLodTier(0, 1, 1, false)).toBe(1);
    expect(evaluateChunkLodTier(1, 1, 1, false)).toBe(1);
    expect(evaluateChunkLodTier(2, 1, 1, false)).toBe(3);
  });

  it('produces disjoint full/mid/hlod sets and honors +1 Chebyshev unload hysteresis', () => {
    const scratch = createChunkLodPlanScratch();
    const centerX = 2.5 * CHUNK_SIZE_WU;
    const centerZ = 2.5 * CHUNK_SIZE_WU;
    const loaded = new Set<string>(['2,2', '3,2', '5,2', '0,0', '5,5']);

    // High tier: loadRadius = 2, hlodRadius = 3 -> unloadRadius = 4
    const plan = computeChunkLodPlan(centerX, centerZ, 2, 3, true, loaded, scratch);
    expect(plan.centerCx).toBe(2);
    expect(plan.centerCy).toBe(2);
    expect(plan.fullKeys.length).toBe(9); // 3x3 inner ring
    expect(plan.midKeys.length).toBeGreaterThan(0);
    expect(plan.hlodKeys.length).toBeGreaterThan(0);

    // Every bucket must be strictly disjoint
    const seen = new Set<string>();
    for (const k of [...plan.fullKeys, ...plan.midKeys, ...plan.hlodKeys]) {
      expect(seen.has(k)).toBe(false);
      seen.add(k);
    }

    // (5,2) is Chebyshev dist 3 <= unloadR (4) -> kept; (5,5) is dist 3 -> kept
    expect(plan.toUnload).toEqual([]);

    // Moving focus to (0,0) with hlodR=2 (unloadR=3) must unload (5,2) and (5,5)
    const farPlan = computeChunkLodPlan(100, 100, 1, 2, true, loaded, scratch);
    expect(farPlan.toUnload).toContain('5,2');
    expect(farPlan.toUnload).toContain('5,5');
    expect(farPlan.toUnload).not.toContain('2,2');
  });
});

describe('Stage 3: Deterministic Modular 1987 Madras Building Kit', () => {
  const sampleBuildings: BuildingRect[] = [
    { id: 'b1', x: 4000, y: 4000, w: 120, h: 90, district: 'old_town', wallColor: '#c48f65', roofColor: '#8d5b3e', heightOffset: 10, typology: 'shophouse' },
    { id: 'b2', x: 4220, y: 4020, w: 150, h: 110, district: 'film_street', wallColor: '#d4c2a3', roofColor: '#8f7d63', heightOffset: 16, typology: 'apartment' },
    { id: 'b3', x: 4460, y: 4010, w: 160, h: 120, district: 'film_street', wallColor: '#b5523b', roofColor: '#6d3023', heightOffset: 14, typology: 'cinema_hall' },
    { id: 'b4', x: 4120, y: 4240, w: 140, h: 100, district: 'harbour_row', wallColor: '#c95c48', roofColor: '#7a3529', heightOffset: 18, typology: 'indo_saracenic' },
    { id: 'b5', x: 4360, y: 4240, w: 72, h: 64, district: 'old_town', wallColor: '#9c7c5c', roofColor: '#634f3b', heightOffset: 3, typology: 'tea_stall' },
  ];

  it('is 100% deterministic for identical chunk keys and populates all modular categories', () => {
    const a = generateChunkModularBuildings('1,1', sampleBuildings, 1.0);
    const b = generateChunkModularBuildings('1,1', sampleBuildings, 1.0);

    expect(a).toEqual(b);
    expect(a.trimBoxes.length).toBeGreaterThan(0);
    expect(a.windowDarkBoxes.length).toBeGreaterThan(0);
    expect(a.windowLitBoxes.length).toBeGreaterThan(0);
    expect(a.signageBoxes.length).toBeGreaterThan(0);
    expect(a.waterTanks.length).toBeGreaterThan(0);
    expect(a.wires.length).toBeGreaterThan(0);
  });

  it('returns empty arrays when detailScale <= 0 and respects per-chunk instance caps', () => {
    const empty = generateChunkModularBuildings('1,1', sampleBuildings, 0);
    expect(empty.trimBoxes).toHaveLength(0);
    expect(empty.windowDarkBoxes).toHaveLength(0);
    expect(empty.windowLitBoxes).toHaveLength(0);
    expect(empty.signageBoxes).toHaveLength(0);
    expect(empty.waterTanks).toHaveLength(0);
    expect(empty.wires).toHaveLength(0);

    // Dense city chunk still obeys hard per-chunk caps
    const city = generateExpandedMadrasCity([], []);
    const byChunk = new Map<string, BuildingRect[]>();
    for (const b of city.buildings) {
      const k = b.chunkKey ?? chunkKeyAtWorldPos(b.x + b.w * 0.5, b.y + b.h * 0.5);
      const list = byChunk.get(k);
      if (list) list.push(b);
      else byChunk.set(k, [b]);
    }
    const denseChunk = Array.from(byChunk.entries()).sort((x, y) => y[1].length - x[1].length)[0];
    const layout = generateChunkModularBuildings(denseChunk[0], denseChunk[1], 1.0);
    expect(layout.trimBoxes.length).toBeLessThanOrEqual(220);
    expect(layout.windowDarkBoxes.length).toBeLessThanOrEqual(260);
    expect(layout.windowLitBoxes.length).toBeLessThanOrEqual(140);
    expect(layout.signageBoxes.length).toBeLessThanOrEqual(72);
    expect(layout.waterTanks.length).toBeLessThanOrEqual(48);
    expect(layout.wires.length).toBeLessThanOrEqual(24);
  });
});

describe('Stage 3: Instanced Vegetation & 1987 Madras Street Props', () => {
  it('generates deterministic props across the Madras world with zero road/building/water overlap', () => {
    const city = generateExpandedMadrasCity([], []);
    const buildingsByChunk = new Map<string, BuildingRect[]>();
    for (const b of city.buildings) {
      const k = b.chunkKey ?? chunkKeyAtWorldPos(b.x + b.w * 0.5, b.y + b.h * 0.5);
      const list = buildingsByChunk.get(k);
      if (list) list.push(b);
      else buildingsByChunk.set(k, [b]);
    }

    let totalTrees = 0;
    let totalShrubs = 0;
    let totalBeachGrass = 0;
    let totalStreetProps = 0;

    for (let cy = 0; cy < 6; cy++) {
      for (let cx = 0; cx < 6; cx++) {
        const key = `${cx},${cy}`;
        const x0 = cx * CHUNK_SIZE_WU;
        const z0 = cy * CHUNK_SIZE_WU;
        const buildings = buildingsByChunk.get(key) ?? [];
        const roads = city.roads.filter(
          (r) =>
            r.x + r.w >= x0 &&
            r.x <= x0 + CHUNK_SIZE_WU &&
            r.y + r.h >= z0 &&
            r.y <= z0 + CHUNK_SIZE_WU
        );

        const first = generateChunkEnvironmentProps(key, buildings, roads, 1.0);
        const second = generateChunkEnvironmentProps(key, buildings, roads, 1.0);
        expect(first).toEqual(second);

        totalTrees += first.shadeTrees.length;
        totalShrubs += first.shrubs.length;
        totalBeachGrass += first.beachGrass.length;
        totalStreetProps += first.streetProps.length;

        const allPoints = [
          ...first.shadeTrees.map((t) => ({ x: t.x, z: t.z })),
          ...first.shrubs.map((s) => ({ x: s.x, z: s.z })),
          ...first.beachGrass.map((g) => ({ x: g.x, z: g.z })),
          ...first.streetProps.map((p) => ({ x: p.x, z: p.z })),
        ];

        for (const pt of allPoints) {
          const surf = getTerrainSurfaceKind(pt.x, pt.z);
          expect(surf).not.toBe('water');
          expect(surf).not.toBe('canal');

          for (const b of buildings) {
            const insideBuilding =
              pt.x > b.x && pt.x < b.x + b.w && pt.z > b.y && pt.z < b.y + b.h;
            expect(insideBuilding).toBe(false);
          }
          for (const r of roads) {
            const insideRoad =
              pt.x > r.x && pt.x < r.x + r.w && pt.z > r.y && pt.z < r.y + r.h;
            expect(insideRoad).toBe(false);
          }
        }
      }
    }

    expect(totalTrees).toBeGreaterThan(25);
    expect(totalShrubs).toBeGreaterThan(50);
    expect(totalBeachGrass).toBeGreaterThan(20);
    expect(totalStreetProps).toBeGreaterThan(40);
  });

  it('returns empty collections when densityScale is 0 (Low / Software-GL)', () => {
    const city = generateExpandedMadrasCity([], []);
    const res = generateChunkEnvironmentProps('2,2', city.buildings, city.roads, 0);
    expect(res.shadeTrees).toHaveLength(0);
    expect(res.shrubs).toHaveLength(0);
    expect(res.beachGrass).toHaveLength(0);
    expect(res.streetProps).toHaveLength(0);
  });
});

describe('Stage 3: Blended Terrain Splat Colors & Procedural Detail Maps', () => {
  it('computes bounded [0..1] distinct splat colors across all terrain surface types', () => {
    const kinds: TerrainSurfaceKind[] = [
      'sand',
      'promenade',
      'harbour',
      'hill_grass',
      'urban',
      'canal',
      'water',
    ];
    const out = { r: 0, g: 0, b: 0 };
    const signatures = new Set<string>();

    for (const kind of kinds) {
      computeTerrainVertexSplatColor(5120, 4800, 12, kind, out);
      expect(out.r).toBeGreaterThanOrEqual(0);
      expect(out.r).toBeLessThanOrEqual(1);
      expect(out.g).toBeGreaterThanOrEqual(0);
      expect(out.g).toBeLessThanOrEqual(1);
      expect(out.b).toBeGreaterThanOrEqual(0);
      expect(out.b).toBeLessThanOrEqual(1);
      signatures.add(`${Math.round(out.r * 50)},${Math.round(out.g * 50)},${Math.round(out.b * 50)}`);
    }

    expect(signatures.size).toBe(kinds.length);
  });

  it('generates tileable linear-space DataTexture detail normal & roughness maps offline', () => {
    const maps = createTerrainDetailMaps(64, 24, 4);
    expect(maps.normalMap).toBeInstanceOf(THREE.DataTexture);
    expect(maps.roughnessMap).toBeInstanceOf(THREE.DataTexture);
    expect(maps.normalMap.colorSpace).toBe(THREE.NoColorSpace);
    expect(maps.roughnessMap.colorSpace).toBe(THREE.NoColorSpace);
    expect(maps.normalMap.wrapS).toBe(THREE.RepeatWrapping);
    expect(maps.roughnessMap.wrapT).toBe(THREE.RepeatWrapping);
    expect(maps.normalMap.image.width).toBe(64);
    expect(maps.roughnessMap.image.height).toBe(64);
    maps.dispose();
  });
});

describe('Stage 3: Texture Memory Budget, Mip Streaming & Offline-Safe KTX2 Hook', () => {
  it('estimates GPU texture bytes accurately across RGBA8 / KTX2 formats and mipmaps', () => {
    const rgbaNoMip = estimateTextureBytes(1024, 1024, 'rgba8', false);
    const rgbaMip = estimateTextureBytes(1024, 1024, 'rgba8', true);
    const uastcMip = estimateTextureBytes(1024, 1024, 'ktx2_uastc', true);
    const etc1sMip = estimateTextureBytes(1024, 1024, 'ktx2_etc1s', true);

    expect(rgbaNoMip).toBe(4 * 1024 * 1024);
    expect(rgbaMip).toBeGreaterThan(rgbaNoMip);
    expect(uastcMip).toBeLessThan(rgbaMip / 3);
    expect(etc1sMip).toBeLessThan(uastcMip);
  });

  it('tightens mip streaming tiers as distance or memory utilization rises', () => {
    expect(computeMipStreamTier(300, 0.3)).toBe('full');
    expect(computeMipStreamTier(1000, 0.3)).toBe('half');
    expect(computeMipStreamTier(2000, 0.3)).toBe('quarter');
    // Under heavy memory pressure (>85%), 600 wu steps down from full to half
    expect(computeMipStreamTier(600, 0.9)).toBe('half');
  });

  it('evicts LRU unpinned textures when exceeding budget while protecting pinned core textures', async () => {
    const mgr = new TextureBudgetManager(8); // 8 MB floor budget
    mgr.registerTexture({
      id: 'core_pinned',
      texture: null,
      width: 1024,
      height: 1024,
      format: 'rgba8',
      mipmapped: false, // 4 MB
      pinned: true,
    });

    mgr.advanceFrame();
    mgr.registerTexture({
      id: 'stream_old',
      texture: null,
      width: 1024,
      height: 1024,
      format: 'rgba8',
      mipmapped: false, // +4 MB = 8 MB (fits)
      pinned: false,
    });

    mgr.advanceFrame();
    mgr.registerTexture({
      id: 'stream_new',
      texture: null,
      width: 1024,
      height: 1024,
      format: 'rgba8',
      mipmapped: false, // +4 MB -> triggers eviction of stream_old
      pinned: false,
    });

    const stats = mgr.getStats();
    expect(stats.evictedCount).toBe(1);
    expect(stats.usedBytes).toBeLessThanOrEqual(stats.budgetBytes);
    expect(stats.trackedCount).toBe(2); // core_pinned + stream_new
    expect(mgr.formatTelemetryLabel()).toContain('MB');

    // Offline-safe KTX2 hook immediately returns procedural fallback when available === false
    const fallback = new THREE.DataTexture(new Uint8Array(4), 1, 1);
    const resolved = await mgr.tryLoadKtx2Texture(
      {
        id: 'madras_asphalt_ktx2',
        url: '/textures/asphalt.ktx2',
        width: 1024,
        height: 1024,
        format: 'ktx2_uastc',
        colorSpace: 'srgb',
        available: false,
      },
      {} as THREE.WebGLRenderer,
      fallback
    );
    expect(resolved).toBe(fallback);

    fallback.dispose();
    mgr.dispose();
  });
});

describe('Stage 3: Hardened GLB Manifest License, Scale, Orientation & SHA-256 Validator', () => {
  it('validates the real /public/models/manifest.json v3 (16/16 compliant)', () => {
    const raw = readFileSync(resolve(process.cwd(), 'public/models/manifest.json'), 'utf8');
    const manifest = JSON.parse(raw) as ModelManifest;
    const report = validateManifestLicenseAndContract(manifest);
    expect(report.valid).toBe(true);
    expect(report.violations).toEqual([]);
    expect(report.checkedEntries).toBe(16);
  });

  it('rejects missing license/author, wrong scale/orientation, or available:true without valid sha256', () => {
    const badManifest: ModelManifest = {
      version: 3,
      unitsPerMeter: 10,
      orientation: 'Z-up',
      assets: {
        char_kai: {
          id: 'char_kai',
          category: 'character',
          url: '/models/char_kai_lod0.glb',
          scale: 1,
          available: true,
          license: '',
          author: '',
          sourceUrl: '',
          sha256: 'not-a-valid-sha256',
        },
      },
    };
    const report = validateManifestLicenseAndContract(badManifest);
    expect(report.valid).toBe(false);
    expect(report.violations.some((v) => v.includes('unitsPerMeter'))).toBe(true);
    expect(report.violations.some((v) => v.includes('orientation'))).toBe(true);
    expect(report.violations.some((v) => v.includes('missing license'))).toBe(true);
    expect(report.violations.some((v) => v.includes('missing author'))).toBe(true);
    expect(report.violations.some((v) => v.includes('sha256'))).toBe(true);
  });
});

describe('Stage 3: Quality Tier Switches (Low & Software-GL Guard)', () => {
  it('keeps Low and Software-GL lightweight while scaling Stage 3 features across Medium / High / Ultra', () => {
    const soft = resolveQualityPreset('ultra', true, 16);
    expect(soft.modularBuildingDetailEnabled).toBe(false);
    expect(soft.terrainDetailNormalsEnabled).toBe(false);
    expect(soft.streetPropsDensity).toBe(0);
    expect(soft.chunkHlodRadius).toBe(1);
    expect(soft.textureMemoryBudgetMb).toBe(32);

    expect(QUALITY_PRESET_SPECS.low.modularBuildingDetailEnabled).toBe(false);
    expect(QUALITY_PRESET_SPECS.low.terrainDetailNormalsEnabled).toBe(false);
    expect(QUALITY_PRESET_SPECS.low.streetPropsDensity).toBe(0);
    expect(QUALITY_PRESET_SPECS.low.chunkHlodRadius).toBe(1);
    expect(QUALITY_PRESET_SPECS.low.textureMemoryBudgetMb).toBe(32);

    expect(QUALITY_PRESET_SPECS.medium.modularBuildingDetailEnabled).toBe(true);
    expect(QUALITY_PRESET_SPECS.medium.terrainDetailNormalsEnabled).toBe(true);
    expect(QUALITY_PRESET_SPECS.medium.chunkHlodRadius).toBe(2);
    expect(QUALITY_PRESET_SPECS.medium.streetPropsDensity).toBeGreaterThan(0);

    expect(QUALITY_PRESET_SPECS.high.chunkHlodRadius).toBe(3);
    expect(QUALITY_PRESET_SPECS.high.streetPropsDensity).toBeGreaterThan(
      QUALITY_PRESET_SPECS.medium.streetPropsDensity
    );
    expect(QUALITY_PRESET_SPECS.high.textureMemoryBudgetMb).toBe(128);

    expect(QUALITY_PRESET_SPECS.ultra.chunkHlodRadius).toBe(4);
    expect(QUALITY_PRESET_SPECS.ultra.streetPropsDensity).toBe(1.0);
    expect(QUALITY_PRESET_SPECS.ultra.textureMemoryBudgetMb).toBe(256);
  });
});
